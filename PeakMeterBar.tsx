import React, { useEffect, useRef, useState } from 'react';

interface PeakMeterBarProps {
  /** Linear peak amplitude 0..1.2 */
  level: number;
  clipped?: boolean;
  onResetClip?: () => void;
  /** Compact inline bar vs slightly taller master bar */
  size?: 'xs' | 'sm';
  showClipBadge?: boolean;
  className?: string;
}

/**
 * Color-coded peak/RMS dB meter bar:
 * - Green: -48 dB .. -12 dB
 * - Amber/Yellow: -12 dB .. -3 dB
 * - Red: -3 dB .. 0 dB+
 * Includes a sticky peak-hold tick mark and clickable CLIP light.
 */
export const PeakMeterBar: React.FC<PeakMeterBarProps> = ({
  level,
  clipped = false,
  onResetClip,
  size = 'xs',
  showClipBadge = true,
  className = '',
}) => {
  const [holdPct, setHoldPct] = useState(0);
  const holdValueRef = useRef(0);
  const holdUntilRef = useRef(0);
  const latestPctRef = useRef(0);

  const clamped = Math.max(0, level);
  const db = clamped <= 0.002 ? -60 : Math.min(3, 20 * Math.log10(clamped));
  // Map -48 dB..+0 dB -> 0%..100%
  const pct = db <= -48 ? 0 : Math.min(100, ((db + 48) / 48) * 100);
  latestPctRef.current = pct;

  useEffect(() => {
    const now = performance.now();
    if (pct >= holdValueRef.current) {
      holdValueRef.current = pct;
      holdUntilRef.current = now + 900;
      setHoldPct(pct);
    }
  }, [pct]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = performance.now();
      if (holdValueRef.current <= latestPctRef.current) return;
      if (now >= holdUntilRef.current) {
        const next = Math.max(latestPctRef.current, holdValueRef.current - 6);
        holdValueRef.current = next <= 1 ? 0 : next;
        setHoldPct(holdValueRef.current);
      }
    }, 90);
    return () => window.clearInterval(id);
  }, []);

  const heightCls = size === 'sm' ? 'h-2.5' : 'h-1.5';

  return (
    <div className={`flex items-center gap-1 min-w-0 ${className}`}>
      <div
        className={`relative flex-1 ${heightCls} rounded-full bg-[#13131A] border border-white/[0.06] overflow-hidden min-w-[36px]`}
        aria-label={`Level ${db <= -48 ? '-∞' : db.toFixed(1)} dB`}
      >
        {/* Active color-coded gradient fill */}
        <div
          className="h-full rounded-full transition-[width] duration-75 ease-out will-change-[width]"
          style={{
            width: `${pct}%`,
            background:
              'linear-gradient(90deg, #22C55E 0%, #22C55E 72%, #FACC15 76%, #F97316 90%, #EF4444 100%)',
          }}
        />
        {/* Sticky peak-hold tick mark */}
        {holdPct > 2 && (
          <span
            className="absolute top-0 bottom-0 w-[1.5px] bg-white/90 pointer-events-none transition-[left] duration-150"
            style={{ left: `calc(${Math.min(99, holdPct)}% - 1px)` }}
          />
        )}
      </div>

      {showClipBadge && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onResetClip?.();
          }}
          title={clipped ? 'Signal clipped! Click to clear' : 'No clipping'}
          className={`daw-btn ${
            size === 'sm' ? 'px-1.5 h-3.5 text-[7px]' : 'w-2 h-2 rounded-full'
          } shrink-0 font-mono font-bold tracking-wider flex items-center justify-center rounded-sm cursor-pointer ${
            clipped
              ? 'bg-red-500 text-white shadow-[0_0_8px_rgba(239,68,68,0.85)]'
              : 'bg-[#1D1D26] text-[#4E4E5E]'
          }`}
        >
          {size === 'sm' ? 'CLIP' : null}
        </button>
      )}
    </div>
  );
};
