import React from 'react';
import { AudioWaveform, LayoutGrid, Mic, Piano, Upload, X } from 'lucide-react';
import { Track } from '../types/kaize';

interface AddTrackModalProps {
  onClose: () => void;
  onSelectTrackType: (type: Track['type'], openTool?: 'drums' | 'keys' | 'autopitch') => void;
  onImportFile: (file: File) => void;
}

export const AddTrackModal: React.FC<AddTrackModalProps> = ({
  onClose,
  onSelectTrackType,
  onImportFile,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#111116] border border-[#282834] rounded-2xl shadow-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white">New Track</h2>
            <p className="text-xs text-[#8E8E99] mt-0.5">
              Choose an instrument, record vocals, or import audio straight into your session.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg bg-[#1A1A23] hover:bg-[#252531] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => {
              onSelectTrackType('vocal', 'autopitch');
              onClose();
            }}
            className="p-4 rounded-xl bg-[#16161E] hover:bg-[#1E1E2A] border border-[#262634] hover:border-[#EF4444] text-left space-y-2.5 transition-colors cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-lg bg-[#EF4444]/18 text-[#EF4444] flex items-center justify-center">
              <Mic className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">Voice / Audio</div>
              <div className="text-[11px] text-[#8E8E99]">Record mic takes with AutoPitch™</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectTrackType('beat', 'drums');
              onClose();
            }}
            className="p-4 rounded-xl bg-[#16161E] hover:bg-[#1E1E2A] border border-[#262634] hover:border-[#38BDF8] text-left space-y-2.5 transition-colors cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-lg bg-[#38BDF8]/18 text-[#38BDF8] flex items-center justify-center">
              <LayoutGrid className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">Drum Machine</div>
              <div className="text-[11px] text-[#8E8E99]">Build 16-step beats &amp; bounce</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectTrackType('instrument', 'keys');
              onClose();
            }}
            className="p-4 rounded-xl bg-[#16161E] hover:bg-[#1E1E2A] border border-[#262634] hover:border-[#F59E0B] text-left space-y-2.5 transition-colors cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-lg bg-[#F59E0B]/18 text-[#F59E0B] flex items-center justify-center">
              <Piano className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">Virtual Keys</div>
              <div className="text-[11px] text-[#8E8E99]">Playable synth &amp; chord modes</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectTrackType('audio');
              onClose();
            }}
            className="p-4 rounded-xl bg-[#16161E] hover:bg-[#1E1E2A] border border-[#262634] hover:border-[#A855F7] text-left space-y-2.5 transition-colors cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-lg bg-[#A855F7]/18 text-[#A855F7] flex items-center justify-center">
              <AudioWaveform className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">808 / Bass</div>
              <div className="text-[11px] text-[#8E8E99]">Add samples, loops, or stems</div>
            </div>
          </button>

          <label className="sm:col-span-2 p-4 rounded-xl bg-[#16161E] hover:bg-[#1E1E2A] border border-dashed border-[#343446] hover:border-[#FF6A00] text-left flex items-center gap-3.5 transition-colors cursor-pointer">
            <div className="w-10 h-10 rounded-lg bg-[#FF6A00]/18 text-[#FF6A00] flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">Import Audio File</div>
              <div className="text-[11px] text-[#8E8E99]">Drop WAV, MP3, M4A, AIFF, FLAC, or OGG beats</div>
            </div>
            <input
              type="file"
              accept="audio/*,.wav,.mp3,.m4a,.aiff,.aif,.flac,.ogg,.webm"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onImportFile(f);
                  onClose();
                }
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
};
