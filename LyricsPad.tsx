import React from 'react';
import { FileText } from 'lucide-react';

interface LyricsPadProps {
  value: string;
  onChange: (next: string) => void;
  canEdit: boolean;
}

export const LyricsPad: React.FC<LyricsPadProps> = ({ value, onChange, canEdit }) => {
  return (
    <div className="bg-[#0E0E13] px-4 py-3 h-[228px] flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <FileText className="w-3.5 h-3.5 text-[#FF6A00]" />
          <span>Lyrics &amp; Session Notes</span>
        </div>
        <span className="text-[10px] font-mono text-[#7D7D89]">
          Saved with project
        </span>
      </div>

      <textarea
        value={value}
        disabled={!canEdit}
        onChange={(e) => onChange(e.target.value)}
        placeholder="[Verse 1]&#10;Write your lyrics, melodies, or mix notes here while recording..."
        className="flex-1 w-full rounded-xl bg-[#14141B] border border-[#262632] focus:border-[#FF6A00] p-3 text-sm leading-relaxed text-[#F0F0F5] placeholder-[#686875] outline-none resize-none"
      />
    </div>
  );
};
