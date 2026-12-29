import React from 'react';

export const CitizenHeroBanner: React.FC<{
  eyebrow: string;
  title: string;
  description?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ eyebrow, title, description, badge, actions, children }) => (
  <section className="relative overflow-hidden rounded-2xl bg-[#0B1729] text-white border border-[#14B8A6]/25 shadow-civic3d">
    <div className="absolute inset-0 civic-grid-bg opacity-40 pointer-events-none" aria-hidden="true" />
    <div
      className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-[#14B8A6]/20 blur-3xl pointer-events-none"
      aria-hidden="true"
    />
    <div
      className="absolute -bottom-24 left-12 h-56 w-56 rounded-full bg-[#0F8B83]/20 blur-3xl pointer-events-none"
      aria-hidden="true"
    />
    <div className="relative p-6 md:p-8 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-2 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2DD4BF]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#14B8A6]" />
              {eyebrow}
            </span>
            {badge}
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight leading-tight">
            {title}
          </h1>
          {description && (
            <p className="text-sm text-[#CBD5E1] leading-relaxed">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
      </div>
      {children}
    </div>
  </section>
);

export const CitizenStatusPill: React.FC<{
  tone: 'teal' | 'amber' | 'navy' | 'rose' | 'neutral';
  icon?: React.ReactNode;
  children: React.ReactNode;
}> = ({ tone, icon, children }) => {
  const styles: Record<typeof tone, string> = {
    teal: 'bg-[#E6FAF7] text-[#0B6E68] border-[#99E6DC]',
    amber: 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]',
    navy: 'bg-[#EBF2FA] text-[#102A43] border-[#C6D8EB]',
    rose: 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]',
    neutral: 'bg-[#F3F6FA] text-[#486581] border-[#D8E2EC]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${styles[tone]}`}
    >
      {icon}
      <span>{children}</span>
    </span>
  );
};

export const CitizenSectionTitle: React.FC<{
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}> = ({ eyebrow, title, subtitle, right }) => (
  <div className="flex flex-wrap items-end justify-between gap-3">
    <div>
      {eyebrow && (
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0F8B83] mb-1">
          {eyebrow}
        </div>
      )}
      <h2 className="text-xl md:text-2xl font-bold text-[#0B1729] tracking-tight">{title}</h2>
      {subtitle && <p className="text-sm text-[#486581] mt-1">{subtitle}</p>}
    </div>
    {right && <div className="shrink-0">{right}</div>}
  </div>
);

export const CitizenSkeletonCard: React.FC<{ lines?: number }> = ({ lines = 3 }) => (
  <div className="bg-white border border-[#D8E2EC] rounded-2xl p-5 space-y-3" aria-busy="true">
    <div className="h-4 w-1/3 rounded-md civic-skeleton" />
    {Array.from({ length: lines }).map((_, i) => (
      <div
        key={i}
        className={`h-3.5 rounded-md civic-skeleton ${i === lines - 1 ? 'w-2/3' : 'w-full'}`}
      />
    ))}
  </div>
);
