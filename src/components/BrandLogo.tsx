import { useState } from 'react';

export const RENOVEX_LOGO_SRC =
  '/assets/aistudio/Screenshot_20261221_142229_Drive_476125d3.jpg';

export const RENOVEX_SERVICES_VISUAL_SRC =
  '/assets/aistudio/Screenshot_20261221_142245_Drive_e79850c2.jpg';

export const RENOVEX_INTRO_VIDEO_SRC =
  '/assets/aistudio/_vfx_architect_assemble_2452deab_d759371d.mp4';

interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'w-7 h-7 ring-[1.5px]',
  sm: 'w-9 h-9 ring-2',
  md: 'w-12 h-12 ring-2',
  lg: 'w-24 h-24 ring-[3px]',
  xl: 'w-48 h-48 sm:w-56 sm:h-56 ring-4',
};

/**
 * Displays the circular RENOVEX BAT logo cleanly clipped to its golden outer ring
 * so the screenshot's outer checkerboard background is completely hidden.
 */
export function BrandLogo({ size = 'sm', className = '' }: BrandLogoProps) {
  const [failed, setFailed] = useState(false);

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full overflow-hidden bg-white ring-gold-500/90 shrink-0 select-none ${SIZE_CLASSES[size]} ${className}`}
    >
      {failed ? (
        <span className="w-full h-full bg-brand-700 text-white font-display font-extrabold flex items-center justify-center tracking-tight text-sm">
          <span>R</span>
          <span className="text-gold-400">B</span>
        </span>
      ) : (
        <img
          src={RENOVEX_LOGO_SRC}
          alt="Logo RENOVEX BAT — Bâtir avec précision, livrer avec passion"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover scale-[1.13]"
        />
      )}
    </span>
  );
}
