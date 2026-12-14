import React from 'react';
import { useBranding } from '../../context/BrandingContext';

interface HospitalLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'default' | 'watermark';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<HospitalLogoProps['size']>, string> = {
  sm: 'h-9 w-9',
  md: 'h-11 w-11',
  lg: 'h-14 w-14',
  xl: 'h-36 w-36 sm:h-44 sm:w-44',
};

export const HospitalLogo: React.FC<HospitalLogoProps> = ({
  size = 'md',
  variant = 'default',
  className = '',
}) => {
  const { branding } = useBranding();

  if (branding.logoDataUrl) {
    return (
      <img
        src={branding.logoDataUrl}
        alt={`${branding.hospitalName} logo`}
        className={`${SIZE_CLASSES[size]} rounded-xl object-contain shrink-0 ${
          variant === 'watermark'
            ? 'opacity-10 pointer-events-none select-none'
            : 'bg-white/95 p-1 shadow-xs border border-slate-200/70'
        } ${className}`}
      />
    );
  }

  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-xl flex items-center justify-center shrink-0 ${
        variant === 'watermark'
          ? 'opacity-10 pointer-events-none select-none'
          : 'bg-gradient-to-br from-[#0B4A8B] to-[#0B1F3A] text-white shadow-sm ring-1 ring-white/20'
      } ${className}`}
      aria-hidden={variant === 'watermark' ? 'true' : undefined}
    >
      <svg
        viewBox="0 0 48 48"
        fill="none"
        className="w-[70%] h-[70%]"
        role={variant === 'watermark' ? undefined : 'img'}
        aria-label={variant === 'watermark' ? undefined : branding.hospitalName}
      >
        <path
          d="M24 4L40 10V22C40 32.5 33.1 41.2 24 44C14.9 41.2 8 32.5 8 22V10L24 4Z"
          stroke="currentColor"
          strokeWidth="2.5"
          fill="rgba(255,255,255,0.08)"
        />
        <path
          d="M21 15H27V21H33V27H27V33H21V27H15V21H21V15Z"
          fill="#E2B743"
        />
      </svg>
    </div>
  );
};
