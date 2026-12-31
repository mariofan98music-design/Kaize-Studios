import React from 'react';
import { KaizeLogo } from './KaizeLogo';

interface LoadingScreenProps {
  mode?: 'boot' | 'studio' | 'overlay';
  title?: string;
  subtitle?: string;
}

const EQ_HEIGHTS = [0.42, 0.85, 0.58, 1.0, 0.68, 0.9, 0.48];

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  mode = 'boot',
  title = 'KAIZE STUDIOS',
  subtitle = 'Preparing workspace',
}) => {
  const isOverlay = mode === 'studio' || mode === 'overlay';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`${
        isOverlay
          ? 'fixed inset-0 z-[70] bg-[#08080A]/92 backdrop-blur-xl'
          : 'min-h-screen bg-[#08080A]'
      } text-[#F5F5F7] flex flex-col items-center justify-center p-6 select-none daw-tab-in`}
    >
      {/* Subtle radial studio glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(255,87,34,0.12),transparent_55%)]"
      />

      <div className="relative flex flex-col items-center gap-6 max-w-xs w-full text-center">
        {/* Emblem + Animated Equalizer */}
        <div className="relative w-16 h-16 rounded-2xl bg-[#13131A] border border-white/[0.1] shadow-2xl flex items-center justify-center orange-glow">
          <div className="flex items-end gap-[3.5px] h-7">
            {EQ_HEIGHTS.map((h, i) => (
              <span
                key={i}
                className="w-[3px] rounded-full bg-gradient-to-t from-[#FF5722] to-[#FF9A52] eq-bar-anim"
                style={{
                  height: `${Math.round(h * 100)}%`,
                  animationDelay: `${i * 95}ms`,
                }}
              />
            ))}
          </div>
        </div>

        {/* Brand Logo & Title */}
        <div className="space-y-2 flex flex-col items-center">
          <KaizeLogo size="md" />
          {title !== 'KAIZE STUDIOS' && (
            <span className="font-display text-sm font-bold tracking-tight text-white">
              {title}
            </span>
          )}
          <p className="text-xs text-[#8E8E99] font-medium">{subtitle}</p>
        </div>

        {/* Sleek sweep progress rail */}
        <div className="w-48 h-1 rounded-full bg-[#1C1C24] overflow-hidden relative">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#FF5722] via-[#FF8C3B] to-[#FF5722] shimmer-sweep" />
        </div>
      </div>
    </div>
  );
};
