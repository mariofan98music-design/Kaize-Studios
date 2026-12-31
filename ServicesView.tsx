import React from 'react';
import { AudioLines, Disc3, Music, Package, Sliders, Sparkles } from 'lucide-react';
import { PROMO_SPOTLIGHT_IMG } from '../lib/projectMix';
import { AppRoute } from '../types/kaize';
import { StudioToolsPanel } from './StudioToolsPanel';

interface ServicesViewProps {
  onNavigate: (route: AppRoute) => void;
  onStartNewProject: () => void;
}

export const ServicesView: React.FC<ServicesViewProps> = ({
  onNavigate,
  onStartNewProject,
}) => {
  const cards = [
    {
      title: 'Sounds & Loops',
      description: 'Synthesized 808s, trap drums, melodic samples, and user-imported packs ready to drop into the timeline.',
      cta: 'Browse Sounds',
      icon: <Music className="w-5 h-5 text-[#FF6A00]" />,
      onClick: () => onNavigate('sounds'),
    },
    {
      title: 'Vocal & Mastering Presets',
      description: '17+ studio-calibrated chains featuring live AutoPitch, 5-Band Parametric EQ, De-Esser, and Brickwall Limiting.',
      cta: 'Explore Presets',
      icon: <Sliders className="w-5 h-5 text-[#FF6A00]" />,
      onClick: () => onNavigate('presets'),
    },
    {
      title: 'Beat Packs & Kits',
      description: 'Curated drum kits, percussion stems, and loop packs you can preview and arrange immediately in Studio.',
      cta: 'Open Beat Packs',
      icon: <Package className="w-5 h-5 text-[#FF6A00]" />,
      onClick: () => onNavigate('beat_packs'),
    },
    {
      title: 'Multitrack Studio & Stems',
      description: 'Zero-lag vocal monitoring, live recording waveforms, and lossless 24-bit WAV / 320 kbps MP3 mixdown export.',
      cta: 'Launch Studio',
      icon: <AudioLines className="w-5 h-5 text-[#FF6A00]" />,
      onClick: onStartNewProject,
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <section className="relative overflow-hidden rounded-2xl border border-[#24242E] bg-[#111116]">
        <img
          src={PROMO_SPOTLIGHT_IMG}
          alt="Mastering console and analog VU meters"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0A0A0C] via-[#0A0A0C]/88 to-[#0A0A0C]/35" />
        <div className="relative px-6 py-8 sm:px-8 sm:py-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
              KAIZE Creator Services
            </h1>
            <p className="text-sm text-[#B4B4BE] leading-relaxed">
              Mix-ready vocal chains, sound packs, live studio utilities, and stem exports built straight into your session workflow.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('presets')}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              Vocal &amp; Master Chains
            </button>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#16161D] hover:bg-[#1E1E28] border border-[#2B2B36] text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Disc3 className="w-4 h-4" />
              Open My Library
            </button>
          </div>
        </div>
      </section>

      <div className="grid sm:grid-cols-2 gap-4">
        {cards.map((card) => (
          <div
            key={card.title}
            className="bg-[#121216] border border-[#24242D] rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-lg bg-[#1B1B23] border border-[#2B2B36] flex items-center justify-center">
                {card.icon}
              </div>
              <h2 className="font-display text-base font-semibold text-white">{card.title}</h2>
              <p className="text-xs text-[#9E9EA8] leading-relaxed">{card.description}</p>
            </div>
            <div>
              <button
                type="button"
                onClick={card.onClick}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-lg bg-[#1A1A22] hover:bg-[#23232D] border border-[#2E2E3A] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                {card.cta}
              </button>
            </div>
          </div>
        ))}
      </div>

      <StudioToolsPanel />
    </div>
  );
};
