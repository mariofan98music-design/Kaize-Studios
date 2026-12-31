import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { audioBufferToMp3Blob, audioBufferToWavBlob } from '../lib/audioCache';
import { buildEffectChain } from '../lib/audioEffects';
import { ensureAutoTuneWorklet } from '../lib/autoTuneWorklet';
import { friendlyFirebaseError } from '../lib/validation';
import { StudioProject } from '../types/kaize';
import { useToast } from './Toast';

interface ExportModalProps {
  project: StudioProject;
  buffers: Map<string, AudioBuffer>;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ project, buffers, onClose }) => {
  const { notify } = useToast();
  const [format, setFormat] = useState<'wav' | 'mp3'>('wav');
  const [sampleRate, setSampleRate] = useState<44100 | 48000>(44100);
  const [wavDepth, setWavDepth] = useState<16 | 24>(24);
  const [mp3Kbps, setMp3Kbps] = useState<128 | 192 | 256 | 320>(320);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');

  const handleExport = async () => {
    const hasAnySolo = project.tracks.some((t) => t.solo);
    const activeTracks = project.tracks.filter((t) => !t.muted && (!hasAnySolo || t.solo));

    let maxEnd = 0;
    for (const tr of activeTracks) {
      for (const clip of tr.clips) {
        if (buffers.has(clip.localKey)) {
          maxEnd = Math.max(maxEnd, clip.startTime + clip.duration);
        }
      }
    }

    if (maxEnd <= 0.05) {
      notify('No playable audio clips found to export. Import or record a track first.', 'error');
      return;
    }

    const totalSec = maxEnd + 1.5; // reverb/delay tail headroom
    setRendering(true);
    setProgress(10);
    setStatusText('Rendering multitrack mixdown & DSP effects...');

    try {
      const totalFrames = Math.ceil(totalSec * sampleRate);
      const offline = new OfflineAudioContext(2, totalFrames, sampleRate);
      await ensureAutoTuneWorklet(offline);
      const cleanupNodes: AudioScheduledSourceNode[] = [];

      const masterInput = offline.createGain();
      masterInput.gain.value = project.masterVolume;
      const masterOut = buildEffectChain(
        offline,
        masterInput,
        project.masterEffects,
        cleanupNodes,
        undefined,
        project.bpm
      );
      masterOut.connect(offline.destination);

      for (const track of activeTracks) {
        const preFxBus = offline.createGain();
        preFxBus.channelCount = 2;
        preFxBus.channelCountMode = 'explicit';
        const trackGain = offline.createGain();
        trackGain.gain.value = track.volume;
        const panner = offline.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, track.pan));

        const fxOut = buildEffectChain(
          offline,
          preFxBus,
          track.effects,
          cleanupNodes,
          undefined,
          project.bpm
        );
        fxOut.connect(trackGain);
        trackGain.connect(panner);
        panner.connect(masterInput);

        for (const clip of track.clips) {
          const buf = buffers.get(clip.localKey);
          if (!buf) continue;
          const src = offline.createBufferSource();
          src.buffer = buf;

          const clipGain = offline.createGain();
          const start = Math.max(0, clip.startTime);
          const dur = Math.max(0.01, Math.min(clip.duration, buf.duration - clip.offset));
          clipGain.gain.setValueAtTime(clip.volume, start);
          if (clip.fadeIn > 0) {
            clipGain.gain.setValueAtTime(0.0001, start);
            clipGain.gain.linearRampToValueAtTime(clip.volume, start + Math.min(clip.fadeIn, dur));
          }
          if (clip.fadeOut > 0) {
            clipGain.gain.setValueAtTime(clip.volume, Math.max(start, start + dur - clip.fadeOut));
            clipGain.gain.linearRampToValueAtTime(0.0001, start + dur);
          }

          src.connect(clipGain);
          clipGain.connect(preFxBus);
          src.start(start, Math.max(0, clip.offset), dur);
        }
      }

      const rendered = await offline.startRendering();
      cleanupNodes.forEach((n) => {
        try {
          n.stop();
        } catch {
          // ignore
        }
      });

      setProgress(55);
      let outBlob: Blob;
      let ext: string;

      if (format === 'wav') {
        setStatusText(`Encoding stereo ${wavDepth}-bit WAV...`);
        outBlob = audioBufferToWavBlob(rendered, wavDepth);
        ext = 'wav';
        setProgress(100);
      } else {
        setStatusText(`Encoding stereo ${mp3Kbps} kbps MP3...`);
        outBlob = await audioBufferToMp3Blob(rendered, mp3Kbps, (pct) => {
          setProgress(55 + Math.round(pct * 0.45));
        });
        ext = 'mp3';
      }

      const safeTitle = project.title.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 60) || 'kaize_mix';
      const url = URL.createObjectURL(outBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeTitle}.${ext}`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);

      notify(`Exported ${safeTitle}.${ext} (${(outBlob.size / (1024 * 1024)).toFixed(2)} MB).`, 'success');
      onClose();
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#131318] border border-[#2A2A35] rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">Export Mixdown</h2>
          <button
            type="button"
            disabled={rendering}
            onClick={onClose}
            aria-label="Close"
            className="text-[#8E8E99] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-[#A1A1AA] leading-relaxed">
          Renders all unmuted tracks offline with real clip fades, volume, pan, track effects chains, and master bus processing applied.
        </p>

        <div className="space-y-4">
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1.5">Format</label>
            <div className="grid grid-cols-2 gap-2">
              {(['wav', 'mp3'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setFormat(fmt)}
                  className={`min-h-[42px] rounded-lg border text-xs font-semibold uppercase cursor-pointer ${
                    format === fmt
                      ? 'bg-orange-500/15 border-orange-500 text-white'
                      : 'bg-[#191921] border-[#2C2C38] text-[#A1A1AA]'
                  }`}
                >
                  {fmt === 'wav' ? 'WAV (Lossless)' : 'MP3 (Compressed)'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Sample Rate</label>
              <select
                value={sampleRate}
                onChange={(e) => setSampleRate(Number(e.target.value) as 44100 | 48000)}
                className="w-full min-h-[40px] px-3 bg-[#191921] border border-[#2C2C38] rounded-lg text-xs font-mono outline-none"
              >
                <option value={44100}>44.1 kHz</option>
                <option value={48000}>48.0 kHz</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">
                {format === 'wav' ? 'Bit Depth' : 'Bitrate'}
              </label>
              {format === 'wav' ? (
                <select
                  value={wavDepth}
                  onChange={(e) => setWavDepth(Number(e.target.value) as 16 | 24)}
                  className="w-full min-h-[40px] px-3 bg-[#191921] border border-[#2C2C38] rounded-lg text-xs font-mono outline-none"
                >
                  <option value={16}>16-bit PCM</option>
                  <option value={24}>24-bit PCM</option>
                </select>
              ) : (
                <select
                  value={mp3Kbps}
                  onChange={(e) => setMp3Kbps(Number(e.target.value) as 128 | 192 | 256 | 320)}
                  className="w-full min-h-[40px] px-3 bg-[#191921] border border-[#2C2C38] rounded-lg text-xs font-mono outline-none"
                >
                  <option value={128}>128 kbps</option>
                  <option value={192}>192 kbps</option>
                  <option value={256}>256 kbps</option>
                  <option value={320}>320 kbps</option>
                </select>
              )}
            </div>
          </div>
        </div>

        {rendering && (
          <div className="space-y-1.5">
            <div className="h-2 rounded-full bg-[#24242E] overflow-hidden">
              <div
                className="h-full bg-orange-500 transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-[11px] font-mono text-[#A1A1AA]">{statusText} ({progress}%)</p>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={rendering}
            onClick={onClose}
            className="min-h-[42px] px-4 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={rendering}
            onClick={handleExport}
            className="inline-flex items-center gap-2 min-h-[42px] px-5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            {rendering ? 'Rendering...' : `Export ${format.toUpperCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
};
