import React, { useId, useRef } from 'react';

interface RotaryKnobProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  size?: number;
  label?: string;
  valueLabel?: string;
  accentColor?: string;
  showArc?: boolean;
  variant?: 'dark' | 'light';
  onChange: (value: number) => void;
  ariaLabel?: string;
}

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  value,
  min,
  max,
  step = 0.01,
  defaultValue,
  size = 44,
  label,
  valueLabel,
  accentColor = '#FF6A00',
  showArc = true,
  variant = 'dark',
  onChange,
  ariaLabel,
}) => {
  const gradId = useId();
  const dragRef = useRef<{ startY: number; startVal: number } | null>(null);
  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));

  // Sweep from -135 deg to +135 deg (270 deg total)
  const startAngle = -135;
  const endAngle = 135;
  const currentAngle = startAngle + ratio * (endAngle - startAngle);

  const cx = size / 2;
  const cy = size / 2;
  const outerR = size / 2 - 3;
  const knobR = outerR - (showArc ? 5 : 1);

  const polar = (r: number, angleDeg: number) => {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };

  const arcPath = (r: number, fromDeg: number, toDeg: number) => {
    const s = polar(r, fromDeg);
    const e = polar(r, toDeg);
    const largeArc = toDeg - fromDeg > 180 ? 1 : 0;
    return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
  };

  const clampAndSnap = (v: number) => {
    const clamped = Math.max(min, Math.min(max, v));
    const snapped = Math.round(clamped / step) * step;
    return Number(snapped.toFixed(4));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startVal: value };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dy = dragRef.current.startY - e.clientY;
    const sensitivity = (max - min) / 140;
    onChange(clampAndSnap(dragRef.current.startVal + dy * sensitivity));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? step * 2 : -step * 2;
    onChange(clampAndSnap(value + delta));
  };

  const handleDoubleClick = () => {
    if (defaultValue !== undefined) onChange(defaultValue);
  };

  const indicatorStart = polar(knobR * 0.25, currentAngle);
  const indicatorEnd = polar(knobR * 0.85, currentAngle);

  return (
    <div className="inline-flex flex-col items-center select-none gap-1">
      <div
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel || label || 'Knob control'}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        onDoubleClick={handleDoubleClick}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(clampAndSnap(value + step));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(clampAndSnap(value - step));
          }
        }}
        title={valueLabel ? `${label || ''} ${valueLabel}`.trim() : undefined}
        style={{ width: size, height: size }}
        className="relative cursor-ns-resize touch-none rounded-full focus-visible:outline-2 focus-visible:outline-orange-500"
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {showArc && (
            <>
              <path
                d={arcPath(outerR, startAngle, endAngle)}
                fill="none"
                stroke="#2A2A34"
                strokeWidth={2.5}
                strokeLinecap="round"
              />
              {ratio > 0.01 && (
                <path
                  d={arcPath(outerR, startAngle, currentAngle)}
                  fill="none"
                  stroke={accentColor}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
              )}
            </>
          )}
          <defs>
            <radialGradient id={gradId} cx="35%" cy="30%" r="75%">
              {variant === 'light' ? (
                <>
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="100%" stopColor="#D4D4DC" />
                </>
              ) : (
                <>
                  <stop offset="0%" stopColor="#2F2F39" />
                  <stop offset="100%" stopColor="#121217" />
                </>
              )}
            </radialGradient>
          </defs>
          <circle
            cx={cx}
            cy={cy}
            r={knobR}
            fill={`url(#${gradId})`}
            stroke={variant === 'light' ? '#FFFFFF' : '#343440'}
            strokeWidth={1}
          />
          <line
            x1={indicatorStart.x}
            y1={indicatorStart.y}
            x2={indicatorEnd.x}
            y2={indicatorEnd.y}
            stroke={variant === 'light' ? '#111115' : '#F5F5F7'}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </svg>
      </div>
      {label && (
        <span className="text-[11px] text-[#B4B4BE] leading-none font-medium whitespace-nowrap">
          {label}
        </span>
      )}
      {valueLabel && (
        <span className="text-[10px] font-mono tabular-nums text-[#71717A] leading-none">
          {valueLabel}
        </span>
      )}
    </div>
  );
};
