import React, { useEffect, useRef } from 'react';

interface SpectrumVisualizerProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  isRecording?: boolean;
  height?: number;
  className?: string;
}

export const SpectrumVisualizer: React.FC<SpectrumVisualizerProps> = ({
  analyser,
  isPlaying,
  isRecording = false,
  height = 28,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<number[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bars = 28;
    if (peaksRef.current.length !== bars) {
      peaksRef.current = new Array(bars).fill(0);
    }

    let rafId = 0;
    const freqData = new Uint8Array(analyser ? analyser.frequencyBinCount : 64);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (analyser && isPlaying) {
        analyser.getByteFrequencyData(freqData);
      }

      const gap = 2;
      const barW = Math.max(2, (w - gap * (bars - 1)) / bars);

      for (let i = 0; i < bars; i++) {
        // Logarithmic-ish mapping so sub/bass through highs all look active & balanced
        const binIdx = Math.min(
          freqData.length - 1,
          Math.floor(Math.pow(i / bars, 1.35) * (freqData.length * 0.72))
        );
        const raw = analyser && isPlaying ? freqData[binIdx] / 255 : 0;
        const val = Math.max(0.06, raw);
        const barH = Math.round(val * (h - 2));

        // Peak hold decay
        if (val >= peaksRef.current[i]) {
          peaksRef.current[i] = val;
        } else {
          peaksRef.current[i] = Math.max(0.06, peaksRef.current[i] - 0.025);
        }

        const x = i * (barW + gap);
        const y = h - barH;

        const grad = ctx.createLinearGradient(0, h, 0, 0);
        if (isRecording) {
          grad.addColorStop(0, 'rgba(239,68,68,0.45)');
          grad.addColorStop(0.7, '#EF4444');
          grad.addColorStop(1, '#FCA5A5');
        } else {
          grad.addColorStop(0, 'rgba(255,106,0,0.35)');
          grad.addColorStop(0.6, '#FF6A00');
          grad.addColorStop(1, '#FDE047');
        }

        ctx.fillStyle = isPlaying ? grad : 'rgba(255,255,255,0.09)';
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 1.5);
        ctx.fill();

        // Crisp peak cap
        if (isPlaying && peaksRef.current[i] > 0.12) {
          const capY = Math.max(0, h - Math.round(peaksRef.current[i] * (h - 2)) - 2);
          ctx.fillStyle = isRecording ? '#FCA5A5' : '#FFFFFF';
          ctx.fillRect(x, capY, barW, 1.5);
        }
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [analyser, isPlaying, isRecording]);

  return (
    <canvas
      ref={canvasRef}
      width={168}
      height={height}
      aria-label="Live master frequency spectrum"
      className={`rounded-md bg-[#09090D] border border-[#23232E] px-1.5 py-0.5 ${className}`}
    />
  );
};
