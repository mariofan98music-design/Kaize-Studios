import React from 'react';

interface KaizeLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-7 w-[96px]',
  md: 'h-8 w-[112px]',
  lg: 'h-12 w-[160px]',
};

export const KaizeLogo: React.FC<KaizeLogoProps> = ({ size = 'md', className = '' }) => {
  return (
    <span
      className={`relative inline-flex items-center justify-center overflow-hidden shrink-0 select-none ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src="/assets/aistudio/image_feb908f4.png"
        alt="KAIZE STUDIOS"
        className="w-full h-full object-cover object-center scale-[1.15] mix-blend-lighten pointer-events-none"
      />
    </span>
  );
};
