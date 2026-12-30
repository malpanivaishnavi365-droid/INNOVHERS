import React from 'react';

export type NirikshanLogoVariant = 'horizontal' | 'eye' | 'white' | 'dark';

interface NirikshanLogoProps {
  variant?: NirikshanLogoVariant;
  className?: string;
  subtitle?: string;
}

export const NirikshanLogo: React.FC<NirikshanLogoProps> = ({
  variant = 'horizontal',
  className = 'h-8 w-auto',
  subtitle,
}) => {
  const isLightText = variant === 'white';
  const showWordmark = variant !== 'eye';

  return (
    <div className="inline-flex items-center gap-2.5 min-w-0 select-none">
      {/* Deep layered 3D Eye icon (#070B19 socket, #1D4ED8 iris, #38C6D9 glowing core, white highlight) */}
      <svg
        viewBox="0 0 48 36"
        className={`${className} shrink-0`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="NIRIKSHAN 3D Eye Icon"
      >
        <defs>
          <radialGradient id="nirikshanIrisGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#38C6D9" />
            <stop offset="55%" stopColor="#1D4ED8" />
            <stop offset="100%" stopColor="#070B19" />
          </radialGradient>
        </defs>
        {/* Outer socket (#070B19) */}
        <path
          d="M3 18C8.5 7.5 16 3 24 3C32 3 39.5 7.5 45 18C39.5 28.5 32 33 24 33C16 33 8.5 28.5 3 18Z"
          fill="#070B19"
          stroke="#38C6D9"
          strokeWidth="1.6"
        />
        {/* Iris (#1D4ED8) */}
        <circle cx="24" cy="18" r="10.2" fill="url(#nirikshanIrisGrad)" stroke="#2457C5" strokeWidth="1.2" />
        {/* Glowing core (#38C6D9) */}
        <circle cx="24" cy="18" r="4.6" fill="#38C6D9" />
        <circle cx="24" cy="18" r="2.1" fill="#070B19" />
        {/* White specular highlight */}
        <circle cx="27.2" cy="14.6" r="1.7" fill="#FFFFFF" fillOpacity="0.95" />
        <circle cx="20.5" cy="21" r="0.8" fill="#FFFFFF" fillOpacity="0.65" />
      </svg>

      {showWordmark && (
        <span
          className="inline-flex items-baseline tracking-tight leading-none"
          style={{ fontFamily: "'Manrope', 'Noto Sans Devanagari', sans-serif" }}
        >
          <span
            className="text-[1.45rem] font-extrabold"
            style={{ color: isLightText ? '#38C6D9' : '#2457C5' }}
          >
            नि
          </span>
          <span
            className="text-[0.95rem] font-extrabold tracking-[0.06em] -ml-0.5"
            style={{ color: isLightText ? '#FFFFFF' : '#101B35' }}
          >
            RAKSHAN
          </span>
        </span>
      )}

      {subtitle && (
        <span
          className={`hidden sm:inline-block border-l pl-2.5 text-[11px] font-medium tracking-wide truncate ${
            isLightText
              ? 'border-white/25 text-[#E8EEEF]/85'
              : 'border-[#DCE4F2] text-[#101B35]/75'
          }`}
        >
          {subtitle}
        </span>
      )}
    </div>
  );
};
