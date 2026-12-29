import React from 'react';

export type NirikshanLogoVariant = 'horizontal' | 'eye' | 'white' | 'dark';

interface NirikshanLogoProps {
  variant?: NirikshanLogoVariant;
  className?: string;
  subtitle?: string;
}

const SRC_MAP: Record<NirikshanLogoVariant, string> = {
  horizontal: '/branding/nirikshan-logo.svg',
  eye: '/branding/nirikshan-eye.svg',
  white: '/branding/nirikshan-logo-white.svg',
  dark: '/branding/nirikshan-logo-dark.svg',
};

export const NirikshanLogo: React.FC<NirikshanLogoProps> = ({
  variant = 'horizontal',
  className = 'h-8 w-auto',
  subtitle,
}) => {
  const isLightText = variant === 'white';
  return (
    <div className="inline-flex items-center gap-2.5 min-w-0 select-none">
      <img
        src={SRC_MAP[variant]}
        alt={variant === 'eye' ? 'NIRIKSHAN' : 'NIRIKSHAN Logo'}
        className={className}
        draggable={false}
      />
      {subtitle && (
        <span
          className={`hidden sm:inline-block border-l pl-2.5 text-[11px] font-medium tracking-wide truncate ${
            isLightText
              ? 'border-white/25 text-[#E8EEEF]/85'
              : 'border-[#E8EEEF] text-[#173B57]/75'
          }`}
        >
          {subtitle}
        </span>
      )}
    </div>
  );
};
