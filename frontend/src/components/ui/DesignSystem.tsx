import React from 'react';

export const PageHeader: React.FC<{
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}> = ({ eyebrow, title, description, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E8EEEF]">
    <div className="min-w-0">
      {eyebrow && (
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#159D98] mb-1">
          <span className="h-1.5 w-1.5 rounded-full bg-[#159D98]" />
          {eyebrow}
        </div>
      )}
      <h1 className="text-xl sm:text-2xl font-bold text-[#102A43] tracking-tight">{title}</h1>
      {description && <p className="text-sm text-[#486581] mt-1 max-w-3xl">{description}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const SectionCard: React.FC<{
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, right, children, className = '' }) => (
  <section className={`bg-white border border-[#E8EEEF] rounded-xl shadow-civic ${className}`}>
    {(title || right) && (
      <div className="px-5 py-3.5 border-b border-[#E8EEEF] flex flex-wrap items-center justify-between gap-2">
        <div>
          {title && <h2 className="text-sm font-bold text-[#102A43]">{title}</h2>}
          {subtitle && <p className="text-xs text-[#627D98] mt-0.5">{subtitle}</p>}
        </div>
        {right && <div className="flex items-center gap-2">{right}</div>}
      </div>
    )}
    <div className="p-5">{children}</div>
  </section>
);

export const StatTile: React.FC<{
  label: string;
  value: string | number;
  hint?: string;
  accent?: 'navy' | 'teal' | 'amber' | 'danger';
  icon?: React.ReactNode;
}> = ({ label, value, hint, accent = 'navy', icon }) => {
  const accentBar =
    accent === 'teal'
      ? 'bg-[#159D98]'
      : accent === 'amber'
      ? 'bg-[#C18B45]'
      : accent === 'danger'
      ? 'bg-[#B94A3E]'
      : 'bg-[#102A43]';
  return (
    <div className="bg-white border border-[#E8EEEF] rounded-xl p-4 shadow-civic relative overflow-hidden">
      <div className={`absolute top-0 left-0 right-0 h-0.5 ${accentBar}`} />
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#627D98]">{label}</span>
        {icon && <span className="text-[#159D98]">{icon}</span>}
      </div>
      <div className="mt-2 text-2xl font-bold text-[#102A43] font-display">{value}</div>
      {hint && <div className="mt-1 text-xs text-[#486581]">{hint}</div>}
    </div>
  );
};

export const SkeletonRows: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="space-y-3 animate-pulse" aria-busy="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-11 rounded-lg bg-[#E8EEEF]/70" />
    ))}
  </div>
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="border border-dashed border-[#D5E0E2] bg-[#F7F9F8] rounded-xl py-10 px-6 text-center">
    {icon && <div className="mx-auto mb-3 w-10 h-10 rounded-full bg-[#E8EEEF] text-[#173B57] flex items-center justify-center">{icon}</div>}
    <div className="text-sm font-semibold text-[#102A43]">{title}</div>
    {description && <p className="text-xs text-[#486581] mt-1 max-w-md mx-auto">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);
