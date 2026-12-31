import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Headphones,
  Mic,
  RefreshCw,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { PeakMeterBar } from './PeakMeterBar';

export type InputChannelMode = 'mono1' | 'mono2' | 'stereo';

export interface AudioIOSettings {
  inputDeviceId: string;
  outputDeviceId: string;
  inputChannel: InputChannelMode;
  inputGain: number;
  lowLatency: boolean;
}

interface AudioIOPopoverProps {
  settings: AudioIOSettings;
  liveInputLevel: number;
  onChange: (patch: Partial<AudioIOSettings>) => void;
  onClose: () => void;
}

export const AudioIOPopover: React.FC<AudioIOPopoverProps> = ({
  settings,
  liveInputLevel,
  onChange,
  onClose,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [permError, setPermError] = useState<string | null>(null);
  const [sinkSupported, setSinkSupported] = useState(false);

  const refreshDevices = useCallback(async (requestPermission = false) => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    setLoading(true);
    setPermError(null);
    try {
      if (requestPermission) {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        s.getTracks().forEach((t) => t.stop());
      }
      const list = await navigator.mediaDevices.enumerateDevices();
      setInputs(list.filter((d) => d.kind === 'audioinput'));
      setOutputs(list.filter((d) => d.kind === 'audiooutput'));
    } catch {
      setPermError('Microphone permission denied — allow mic access to list named devices.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const testEl = document.createElement('audio') as HTMLAudioElement & { setSinkId?: unknown };
    setSinkSupported(typeof testEl.setSinkId === 'function' || typeof (AudioContext.prototype as AudioContext & { setSinkId?: unknown }).setSinkId === 'function');
    void refreshDevices(false);

    const onHotPlug = () => void refreshDevices(false);
    navigator.mediaDevices?.addEventListener?.('devicechange', onHotPlug);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', onHotPlug);
    };
  }, [refreshDevices]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [onClose]);

  const gainDb =
    settings.inputGain <= 0.01 ? '-∞ dB' : `${settings.inputGain >= 1 ? '+' : ''}${(20 * Math.log10(settings.inputGain)).toFixed(1)} dB`;

  const hasUnnamed = inputs.some((d) => !d.label);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Audio Input & Output Settings"
      className="fixed top-[98px] right-3 sm:right-6 z-[85] w-[332px] max-w-[calc(100vw-24px)] rounded-2xl daw-glass border border-[#323244]/90 shadow-[0_24px_70px_-10px_rgba(0,0,0,0.9)] overflow-hidden daw-menu-in"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-[#38BDF8]/18 border border-[#38BDF8]/35 flex items-center justify-center">
            <Headphones className="w-3.5 h-3.5 text-[#38BDF8]" />
          </div>
          <div>
            <div className="text-xs font-bold text-white leading-tight">Audio I/O Settings</div>
            <div className="text-[10px] text-[#8E8E99]">Mic interface, input gain & playback</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void refreshDevices(hasUnnamed)}
            disabled={loading}
            title="Refresh audio devices"
            className="daw-btn w-6 h-6 rounded-lg hover:bg-white/[0.08] text-[#9A9AA6] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Audio I/O settings"
            className="daw-btn w-6 h-6 rounded-lg hover:bg-white/[0.08] text-[#9A9AA6] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-3.5 space-y-3.5">
        {permError && (
          <div className="px-2.5 py-2 rounded-lg bg-amber-500/12 border border-amber-500/35 text-[10px] text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{permError}</span>
          </div>
        )}

        {/* Input Device */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[10px] font-semibold uppercase tracking-wider text-[#9A9AA6] flex items-center gap-1.5">
              <Mic className="w-3 h-3 text-[#FF8C3B]" />
              Input Device (Mic)
            </label>
            {hasUnnamed && (
              <button
                type="button"
                onClick={() => void refreshDevices(true)}
                className="text-[9px] text-[#38BDF8] hover:underline font-semibold cursor-pointer"
              >
                Unlock device names
              </button>
            )}
          </div>
          <select
            value={settings.inputDeviceId}
            onChange={(e) => onChange({ inputDeviceId: e.target.value })}
            aria-label="Input microphone device"
            className="daw-btn w-full h-8 px-2.5 rounded-lg bg-[#14141D] border border-white/[0.1] hover:border-[#FF6A00]/50 text-xs text-white outline-none cursor-pointer"
          >
            <option value="default" className="bg-[#121218]">
              Default Microphone
            </option>
            {inputs.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId} className="bg-[#121218]">
                {d.label || `Audio Input ${i + 1}`}
              </option>
            ))}
          </select>
        </div>

        {/* Input Channel Mode */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9A9AA6]">
            Input Channel
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'mono1', label: 'Mono Ch 1' },
                { id: 'mono2', label: 'Mono Ch 2' },
                { id: 'stereo', label: 'Stereo 1-2' },
              ] as const
            ).map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onChange({ inputChannel: ch.id })}
                className={`daw-btn h-7 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                  settings.inputChannel === ch.id
                    ? 'bg-[#FF6A00]/18 border-[#FF6A00]/60 text-[#FF8C3B]'
                    : 'bg-[#14141D] border-white/[0.07] text-[#9A9AA6] hover:text-white'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>
        </div>

        {/* Input Gain Trim + Live Signal Meter */}
        <div className="space-y-1.5 p-2.5 rounded-xl bg-[#0D0D14] border border-white/[0.06]">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#D4D4DC]">Input Gain Trim</span>
            <span className="font-mono text-[#FF8C3B] tabular-nums">{gainDb}</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={2.5}
            step={0.05}
            value={settings.inputGain}
            onDoubleClick={() => onChange({ inputGain: 1 })}
            onChange={(e) => onChange({ inputGain: Number(e.target.value) })}
            aria-label="Input gain trim"
            className="w-full studio-slider"
          />
          <PeakMeterBar level={liveInputLevel} size="sm" showClipBadge clipped={liveInputLevel >= 0.99} />
        </div>

        {/* Output Device */}
        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-[#9A9AA6] flex items-center gap-1.5">
            <Volume2 className="w-3 h-3 text-[#38BDF8]" />
            Output Device (Headphones)
          </label>
          <select
            value={settings.outputDeviceId}
            disabled={!sinkSupported && outputs.length <= 1}
            onChange={(e) => onChange({ outputDeviceId: e.target.value })}
            aria-label="Output playback device"
            className="daw-btn w-full h-8 px-2.5 rounded-lg bg-[#14141D] border border-white/[0.1] hover:border-[#38BDF8]/50 text-xs text-white outline-none cursor-pointer disabled:opacity-55"
          >
            <option value="default" className="bg-[#121218]">
              System Default Output
            </option>
            {outputs.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId} className="bg-[#121218]">
                {d.label || `Audio Output ${i + 1}`}
              </option>
            ))}
          </select>
          {!sinkSupported && (
            <p className="text-[9px] text-[#71717A]">
              Output switching uses your browser&apos;s system output here.
            </p>
          )}
        </div>

        {/* Low-Latency Monitor Mode Toggle */}
        <button
          type="button"
          onClick={() => onChange({ lowLatency: !settings.lowLatency })}
          className={`daw-btn w-full px-3 py-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
            settings.lowLatency
              ? 'bg-[#38BDF8]/14 border-[#38BDF8]/50 blue-glow'
              : 'bg-[#14141D] border-white/[0.07] hover:border-white/[0.15]'
          }`}
        >
          <span className="flex items-center gap-2 text-left">
            <Zap className={`w-3.5 h-3.5 ${settings.lowLatency ? 'text-[#38BDF8]' : 'text-[#7D7D89]'}`} />
            <span>
              <span className="block text-[11px] font-semibold text-white">Low-Latency Monitoring</span>
              <span className="block text-[9px] text-[#8E8E99]">Direct interactive buffer (headphones recommended)</span>
            </span>
          </span>
          <span
            className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded-full ${
              settings.lowLatency ? 'bg-[#38BDF8] text-[#051018]' : 'bg-[#23232F] text-[#9A9AA6]'
            }`}
          >
            {settings.lowLatency ? 'ON' : 'OFF'}
          </span>
        </button>

        {/* Studio Raw Audio Fidelity Notice */}
        <div className="text-[9px] text-[#7D7D89] flex items-start gap-1.5 leading-snug">
          <Headphones className="w-3 h-3 shrink-0 mt-0.5 text-[#FF8C3B]" />
          <span>
            Uses raw studio mic capture (no browser echo/noise suppression). Wear headphones when monitoring live to prevent feedback.
          </span>
        </div>
      </div>
    </div>
  );
};
