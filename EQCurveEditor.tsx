import React, { useMemo, useRef, useState } from 'react';

interface EQCurveEditorProps {
  params: Record<string, number | string | boolean>;
  onUpdateParams: (patch: Record<string, number>) => void;
}

type BandKey = 'hpf' | 'low' | 'mud' | 'pres' | 'air';

const SAMPLE_RATE = 48000;
const MIN_F = 20;
const MAX_F = 20000;
const DB_RANGE = 15; // +/- 15 dB

function freqToX(f: number, w: number): number {
  const clamped = Math.max(MIN_F, Math.min(MAX_F, f));
  const t = (Math.log10(clamped) - Math.log10(MIN_F)) / (Math.log10(MAX_F) - Math.log10(MIN_F));
  return t * w;
}

function xToFreq(x: number, w: number): number {
  const t = Math.max(0, Math.min(1, x / Math.max(1, w)));
  return MIN_F * Math.pow(MAX_F / MIN_F, t);
}

function dbToY(db: number, h: number): number {
  const clamped = Math.max(-DB_RANGE, Math.min(DB_RANGE, db));
  return ((DB_RANGE - clamped) / (2 * DB_RANGE)) * h;
}

function yToDb(y: number, h: number): number {
  const db = DB_RANGE - (y / Math.max(1, h)) * (2 * DB_RANGE);
  return Math.round(Math.max(-12, Math.min(12, db)) * 2) / 2;
}

/** Exact RBJ biquad magnitude response at frequency f (in dB) */
function biquadMagDb(
  type: 'highpass' | 'lowpass' | 'lowshelf' | 'highshelf' | 'peaking',
  fc: number,
  q: number,
  gainDb: number,
  f: number
): number {
  const w0 = (2 * Math.PI * Math.min(SAMPLE_RATE * 0.45, Math.max(15, fc))) / SAMPLE_RATE;
  const w = (2 * Math.PI * f) / SAMPLE_RATE;
  const cosw0 = Math.cos(w0);
  const sinw0 = Math.sin(w0);
  const A = Math.pow(10, gainDb / 40);
  const alpha = sinw0 / (2 * Math.max(0.25, q));

  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;

  if (type === 'highpass') {
    b0 = (1 + cosw0) / 2;
    b1 = -(1 + cosw0);
    b2 = (1 + cosw0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosw0;
    a2 = 1 - alpha;
  } else if (type === 'lowpass') {
    b0 = (1 - cosw0) / 2;
    b1 = 1 - cosw0;
    b2 = (1 - cosw0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosw0;
    a2 = 1 - alpha;
  } else if (type === 'peaking') {
    b0 = 1 + alpha * A;
    b1 = -2 * cosw0;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosw0;
    a2 = 1 - alpha / A;
  } else if (type === 'lowshelf') {
    const sqA = Math.sqrt(A);
    const twoSqAlpha = 2 * sqA * (sinw0 / Math.SQRT2);
    b0 = A * (A + 1 - (A - 1) * cosw0 + twoSqAlpha);
    b1 = 2 * A * (A - 1 - (A + 1) * cosw0);
    b2 = A * (A + 1 - (A - 1) * cosw0 - twoSqAlpha);
    a0 = A + 1 + (A - 1) * cosw0 + twoSqAlpha;
    a1 = -2 * (A - 1 + (A + 1) * cosw0);
    a2 = A + 1 + (A - 1) * cosw0 - twoSqAlpha;
  } else {
    const sqA = Math.sqrt(A);
    const twoSqAlpha = 2 * sqA * (sinw0 / Math.SQRT2);
    b0 = A * (A + 1 + (A - 1) * cosw0 + twoSqAlpha);
    b1 = -2 * A * (A - 1 + (A + 1) * cosw0);
    b2 = A * (A + 1 + (A - 1) * cosw0 - twoSqAlpha);
    a0 = A + 1 - (A - 1) * cosw0 + twoSqAlpha;
    a1 = 2 * (A - 1 - (A + 1) * cosw0);
    a2 = A + 1 - (A - 1) * cosw0 - twoSqAlpha;
  }

  const cos1 = Math.cos(w);
  const sin1 = Math.sin(w);
  const cos2 = Math.cos(2 * w);
  const sin2 = Math.sin(2 * w);

  const numRe = b0 + b1 * cos1 + b2 * cos2;
  const numIm = -b1 * sin1 - b2 * sin2;
  const denRe = a0 + a1 * cos1 + a2 * cos2;
  const denIm = -a1 * sin1 - a2 * sin2;

  const magSq = (numRe * numRe + numIm * numIm) / Math.max(1e-12, denRe * denRe + denIm * denIm);
  return 10 * Math.log10(Math.max(1e-6, magSq));
}

export const EQCurveEditor: React.FC<EQCurveEditorProps> = ({ params, onUpdateParams }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState<BandKey | null>(null);

  const lowCut = Number(params.lowCut ?? 90);
  const lowFreq = Number(params.lowFreq ?? 150);
  const lowGain = Number(params.lowGain ?? 0);
  const mudFreq = Number(params.mudFreq ?? 310);
  const mudGain = Number(params.mudGain ?? 0);
  const mudQ = Number(params.mudQ ?? 1.4);
  const midFreq = Number(params.midFreq ?? 3500);
  const midGain = Number(params.midGain ?? 0);
  const midQ = Number(params.midQ ?? 1.1);
  const highFreq = Number(params.highFreq ?? 11500);
  const highGain = Number(params.highGain ?? 0);
  const highCut = Number(params.highCut ?? 20000);

  const W = 340;
  const H = 112;

  const { linePath, areaPath } = useMemo(() => {
    const pts: string[] = [];
    const steps = 68;
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * W;
      const f = xToFreq(x, W);
      let db = 0;
      if (lowCut > 22) db += biquadMagDb('highpass', lowCut, 0.707, 0, f);
      db += biquadMagDb('lowshelf', lowFreq, 0.707, lowGain, f);
      db += biquadMagDb('peaking', mudFreq, mudQ, mudGain, f);
      db += biquadMagDb('peaking', midFreq, midQ, midGain, f);
      db += biquadMagDb('highshelf', highFreq, 0.707, highGain, f);
      if (highCut < 19000) db += biquadMagDb('lowpass', highCut, 0.707, 0, f);
      const y = dbToY(db, H);
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const zeroY = dbToY(0, H).toFixed(1);
    return {
      linePath: `M ${pts.join(' L ')}`,
      areaPath: `M 0,${zeroY} L ${pts.join(' L ')} L ${W},${zeroY} Z`,
    };
  }, [highCut, highFreq, highGain, lowCut, lowFreq, lowGain, midFreq, midGain, midQ, mudFreq, mudGain, mudQ]);

  const nodes: Array<{
    key: BandKey;
    label: string;
    freq: number;
    db: number;
    color: string;
  }> = [
    { key: 'hpf', label: 'HPF', freq: lowCut, db: 0, color: '#60A5FA' },
    { key: 'low', label: 'Low', freq: lowFreq, db: lowGain, color: '#F59E0B' },
    { key: 'mud', label: 'Mud', freq: mudFreq, db: mudGain, color: '#A855F7' },
    { key: 'pres', label: 'Pres', freq: midFreq, db: midGain, color: '#38BDF8' },
    { key: 'air', label: 'Air', freq: highFreq, db: highGain, color: '#FF6A00' },
  ];

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * H;
    const freq = Math.round(xToFreq(x, W));
    const db = yToDb(y, H);

    if (dragging === 'hpf') {
      onUpdateParams({ lowCut: Math.max(20, Math.min(600, Math.round(freq / 5) * 5)) });
    } else if (dragging === 'low') {
      onUpdateParams({
        lowFreq: Math.max(60, Math.min(300, Math.round(freq / 5) * 5)),
        lowGain: db,
      });
    } else if (dragging === 'mud') {
      onUpdateParams({
        mudFreq: Math.max(180, Math.min(650, Math.round(freq / 10) * 10)),
        mudGain: db,
      });
    } else if (dragging === 'pres') {
      onUpdateParams({
        midFreq: Math.max(1200, Math.min(6500, Math.round(freq / 50) * 50)),
        midGain: db,
      });
    } else if (dragging === 'air') {
      onUpdateParams({
        highFreq: Math.max(7500, Math.min(14000, Math.round(freq / 250) * 250)),
        highGain: db,
      });
    }
  };

  return (
    <div className="rounded-lg bg-[#0B0B10] border border-[#242432] p-2 space-y-1.5 select-none">
      <div className="flex items-center justify-between text-[10px] text-[#8E8E99]">
        <span>5-Band Parametric Curve (Drag nodes)</span>
        <span className="font-mono tabular-nums text-[#D4D4DC]">
          {lowCut > 22 ? `HPF ${lowCut}Hz` : 'Full'} · {highCut < 19000 ? `LPF ${(highCut / 1000).toFixed(1)}k` : '20kHz'}
        </span>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragging(null)}
        onPointerLeave={() => setDragging(null)}
        className="w-full h-[108px] rounded bg-[#08080C] border border-white/[0.04] touch-none cursor-crosshair"
      >
        <defs>
          <linearGradient id="kaizeEqFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF6A00" stopOpacity="0.28" />
            <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#A855F7" stopOpacity="0.22" />
          </linearGradient>
        </defs>

        {/* Grid frequency lines (100Hz, 300Hz, 1k, 3k, 10k) */}
        {[100, 300, 1000, 3000, 10000].map((gf) => {
          const gx = freqToX(gf, W);
          return (
            <g key={gf}>
              <line x1={gx} y1={0} x2={gx} y2={H} stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
              <text x={gx + 2} y={H - 3} fill="#52525E" fontSize="7" fontFamily="monospace">
                {gf >= 1000 ? `${gf / 1000}k` : gf}
              </text>
            </g>
          );
        })}

        {/* 0 dB axis */}
        <line x1={0} y1={dbToY(0, H)} x2={W} y2={dbToY(0, H)} stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />

        {/* Curve fill + stroke */}
        <path d={areaPath} fill="url(#kaizeEqFill)" />
        <path d={linePath} fill="none" stroke="#FF8C3B" strokeWidth="2" strokeLinejoin="round" />

        {/* Interactive control handles */}
        {nodes.map((node) => {
          const cx = freqToX(node.freq, W);
          const cy = dbToY(node.db, H);
          const active = dragging === node.key;
          return (
            <g
              key={node.key}
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.currentTarget as SVGGElement).ownerSVGElement?.setPointerCapture?.(e.pointerId);
                setDragging(node.key);
              }}
              className="cursor-grab active:cursor-grabbing"
            >
              <circle
                cx={cx}
                cy={cy}
                r={active ? 7 : 5.5}
                fill={node.color}
                stroke="#09090D"
                strokeWidth="1.8"
              />
              <text
                x={cx}
                y={Math.max(10, cy - 8)}
                textAnchor="middle"
                fill="#E4E4EC"
                fontSize="7.5"
                fontWeight="600"
              >
                {node.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
